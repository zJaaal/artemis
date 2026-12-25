import { LISTING_KIND, PLACE_MODE } from '../constants.js';
import { discover } from '../discover/discover.js';
import { manifest } from '../help/help.js';
import type { AgentFileRead, RefreshListingFn } from '../models.js';
import { messageOf } from '../utils/error-message.js';
import { hasPointer } from './agent-pointer.js';
import { LIST_SEPARATOR, LISTING_REFRESH_FAILED_PREFIX } from './constants.js';
import { readAgentFiles } from './listing-files.js';
import { writeListing } from './listing-write.js';
import { findListing, listingBlock } from './listing.js';

// Wiring: the listing `art new` places or brings up to date. It never fails.

const failure = (file: string, reason: string): string =>
    `${LISTING_REFRESH_FAILED_PREFIX}${file}: ${reason}`;

const unreadable = (reads: readonly AgentFileRead[]): string[] =>
    reads.flatMap((read) => ('problem' in read ? [failure(read.path, read.problem)] : []));

/** Whether a file has a block to refresh, or the pointer of `init` and no block yet. */
function wantsListing(read: AgentFileRead): boolean {
    if (!('text' in read)) {
        return false;
    }

    const { kind } = findListing(read.text);

    return kind === LISTING_KIND.COMPLETE || (kind === LISTING_KIND.NONE && hasPointer(read.text));
}

/**
 * Refreshes each block, and places one after the pointer of `init` where there is none. The commands
 * are loaded only when there is something to do. Load warnings and failures come back as warnings.
 */
export const refreshListing: RefreshListingFn = async (root, { bin, commandsDir }) => {
    const reads = readAgentFiles(root);
    const targets = reads.filter(wantsListing);
    const nothing = { written: [], updated: [] };

    if (!targets.length) {
        return { ...nothing, warnings: unreadable(reads) };
    }

    try {
        const registry = await discover(commandsDir);
        const block = listingBlock(manifest(bin, registry));

        const { failures, ...written } = writeListing({
            root,
            reads,
            block,
            mode: PLACE_MODE.PLACE
        });

        const warnings = [
            ...registry.warnings,
            ...failures.map(({ path: file, reason }) => failure(file, reason))
        ];

        return { ...written, warnings };
    } catch (error) {
        const files = targets.map(({ path: file }) => file).join(LIST_SEPARATOR);

        return { ...nothing, warnings: [...unreadable(reads), failure(files, messageOf(error))] };
    }
};
