import path from 'node:path';

import { AGENTS_DOC_FILE, CLAUDE_DOC_FILE } from '../constants.js';
import { readTextIfExists, realPathOrResolve } from '../edges/files.js';
import type {
    AgentFilePathsFn,
    AgentFileRead,
    ReadAgentFileFn,
    ReadAgentFilesFn
} from '../models.js';
import { messageOf } from '../utils/error-message.js';

// Wiring: the files the command listing lives in, read from the disk.

/** AGENTS.md and CLAUDE.md of a project, in that order. */
export const agentFilePaths: AgentFilePathsFn = (root) => [
    path.join(root, AGENTS_DOC_FILE),
    path.join(root, CLAUDE_DOC_FILE)
];

/** A text file with the file it really is (links followed); undefined when it is not there. */
export const readAgentFile: ReadAgentFileFn = (file) => {
    const text = readTextIfExists(file);

    return text === undefined ? undefined : { path: file, real: realPathOrResolve(file), text };
};

function readOne(file: string): AgentFileRead[] {
    const real = realPathOrResolve(file);

    try {
        const text = readTextIfExists(file);

        return text === undefined ? [] : [{ path: file, real, text }];
    } catch (error) {
        return [{ path: file, real, problem: messageOf(error) }];
    }
}

/** The files among AGENTS.md and CLAUDE.md that are there, once per real path, readable or not. */
export const readAgentFiles: ReadAgentFilesFn = (root) => {
    const reads = agentFilePaths(root).flatMap(readOne);

    return reads.filter(
        (read, index) => reads.findIndex(({ real }) => real === read.real) === index
    );
};
