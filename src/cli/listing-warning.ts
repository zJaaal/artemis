import { manifest } from '../help/help.js';
import type { StaleWarningFn } from '../models.js';
import { resolveWorld } from '../run/world.js';
import { LISTING_STALE_JOINER, LISTING_STALE_PREFIX, LISTING_STALE_SUFFIX } from './constants.js';
import { readAgentFiles } from './listing-files.js';
import { listingBlock, listingFileOf, staleListings } from './listing.js';

// Wiring: the warning of `art help` when the command list is stale. It reads, and writes nothing.

/**
 * Says on stderr that the list in AGENTS.md or CLAUDE.md is not what would be written now. Silent
 * when a command did not load, since the list may differ for that reason alone. A file that cannot
 * be read comes back as a fact with no text, so it is ignored: a warning must never make help fail.
 */
export const staleWarning: StaleWarningFn =
    ({ project, bin, host }) =>
    (registry) => {
        if (registry.warnings.length) {
            return;
        }

        const files = readAgentFiles(project.root).flatMap((read) => listingFileOf(read) ?? []);

        if (!files.length) {
            return;
        }

        const stale = staleListings(files, listingBlock(manifest(bin, registry)));

        if (stale.length) {
            resolveWorld(host).io.stderr.write(
                `${LISTING_STALE_PREFIX}${stale.join(LISTING_STALE_JOINER)}${LISTING_STALE_SUFFIX}\n`
            );
        }
    };
