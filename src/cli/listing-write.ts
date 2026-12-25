import { FILE_ACCESS, LISTING_ACTION } from '../constants.js';
import { createExclusive, writeText } from '../edges/files.js';
import type { ListingFailure, ListingWrite, ProblemWritingFn, WriteListingFn } from '../models.js';
import { messageOf } from '../utils/error-message.js';
import { LISTING_APPEARED_REASON } from './constants.js';
import { agentFilePaths } from './listing-files.js';
import { planFix } from './listing-fix.js';

// Wiring: writes what `planFix` decides, for `art new` and `art doctor --fix`. It never throws.

/** Why the file could not be written, or undefined. A new one is created exclusively: never over another. */
const problemWriting: ProblemWritingFn = ({ file, text, isNew }) => {
    try {
        if (!isNew) {
            writeText(file, text);

            return undefined;
        }

        return createExclusive(file, text) ? undefined : LISTING_APPEARED_REASON;
    } catch (error) {
        return messageOf(error);
    }
};

/**
 * Places or refreshes the block in the files that were read. A file that could not be read is left
 * out and listed with the failures, as is one that cannot be written; the others are still written.
 */
export const writeListing: WriteListingFn = ({ root, reads, block, mode }) => {
    const [agentsPath, claudePath] = agentFilePaths(root);
    const readable = new Map(reads.flatMap((read) => ('text' in read ? [[read.path, read]] : [])));

    const unreadable: ListingFailure[] = reads.flatMap((read) =>
        'problem' in read
            ? [{ access: FILE_ACCESS.READ, path: read.path, reason: read.problem }]
            : []
    );

    const input = { dir: root, agents: readable.get(agentsPath), claude: readable.get(claudePath) };
    const write: ListingWrite = { written: [], updated: [], failures: [...unreadable] };

    const isUnreadable = (file: string): boolean => unreadable.some((read) => read.path === file);

    // With CLAUDE.md unread, nothing says a new AGENTS.md would not be a second copy
    const noNewAgents = input.agents === undefined && isUnreadable(claudePath);

    const steps = planFix(input, block, mode).filter(
        (step) => !isUnreadable(step.path) && !(noNewAgents && step.path === agentsPath)
    );

    steps.forEach(({ path: file, action, text }) => {
        if (text === undefined) {
            return;
        }

        const reason = problemWriting({ file, text, isNew: !readable.has(file) });

        if (reason !== undefined) {
            write.failures.push({ access: FILE_ACCESS.WRITE, path: file, reason });
        } else if (action === LISTING_ACTION.WRITE) {
            write.written.push(file);
        } else {
            write.updated.push(file);
        }
    });

    return write;
};
