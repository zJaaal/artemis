import { LISTING_ACTION, LISTING_KIND, PLACE_MODE } from '../constants.js';
import { discover } from '../discover/discover.js';
import { writeText } from '../edges/files.js';
import { manifest } from '../help/help.js';
import type { ListingRefresh, RefreshListingFn } from '../models.js';
import { messageOf } from '../utils/error-message.js';
import { LIST_SEPARATOR, LISTING_REFRESH_FAILED_PREFIX } from './constants.js';
import { readAgentFiles } from './listing-files.js';
import { findListing, listingBlock, placeListing } from './listing.js';

// Wiring: the listing `art new` brings up to date. It never places a block, and never fails.

const failure = (file: string, reason: string): string =>
    `${LISTING_REFRESH_FAILED_PREFIX}${file}: ${reason}`;

/** Replaces the block of one file, and says so in `refresh`; a file that cannot be written is a warning. */
function replaceBlock(
    { path, text }: { path: string; text: string },
    block: string,
    refresh: ListingRefresh
): void {
    const placed = placeListing(text, block, PLACE_MODE.REPLACE_ONLY);

    if (placed.action !== LISTING_ACTION.UPDATE) {
        return;
    }

    try {
        writeText(path, placed.text);
        refresh.updated.push(path);
    } catch (error) {
        refresh.warnings.push(failure(path, messageOf(error)));
    }
}

/**
 * Refreshes the block of each file that has a complete one. The commands are loaded only when there
 * is such a file. Load warnings and failures come back as warnings.
 */
export const refreshListing: RefreshListingFn = async (root, { bin, commandsDir }) => {
    const refresh: ListingRefresh = { updated: [], warnings: [] };
    const reads = readAgentFiles(root);

    reads.forEach((read) => {
        if ('problem' in read) {
            refresh.warnings.push(failure(read.path, read.problem));
        }
    });

    const targets = reads.flatMap((read) =>
        'text' in read && findListing(read.text).kind === LISTING_KIND.COMPLETE ? [read] : []
    );

    if (!targets.length) {
        return refresh;
    }

    try {
        const registry = await discover(commandsDir);
        const block = listingBlock(manifest(bin, registry));

        refresh.warnings.push(...registry.warnings);
        targets.forEach((target) => replaceBlock(target, block, refresh));
    } catch (error) {
        const files = targets.map(({ path }) => path).join(LIST_SEPARATOR);

        refresh.warnings.push(failure(files, messageOf(error)));
    }

    return refresh;
};
