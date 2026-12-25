import path from 'node:path';

import {
    AGENTS_DOC_FILE,
    LF_EOL,
    LISTING_ACTION,
    LISTING_KIND,
    NEW_AGENTS_TITLE,
    PLACE_MODE
} from '../constants.js';
import type { FixStep, ListingStepFn, PlanFixFn } from '../models.js';
import { findListing, importsAgents, placeListing } from './listing.js';

// Pure: what `art new` and `art doctor --fix` do to AGENTS.md and CLAUDE.md.

const stepOf: ListingStepFn = ({ file, block, mode }) => {
    const { text, action } = placeListing(file.text, block, mode);
    const writes = action === LISTING_ACTION.WRITE || action === LISTING_ACTION.UPDATE;

    return { path: file.path, action, ...(writes ? { text } : {}) };
};

/**
 * One step per file, AGENTS.md first. A file reached by two names (a link) is one step. CLAUDE.md
 * never gets a block appended, and is never created. Under `APPEND` a missing AGENTS.md is created
 * unless CLAUDE.md has a block already or gets one now, so no second copy appears; `PLACE` creates
 * nothing.
 */
export const planFix: PlanFixFn = ({ dir, agents, claude }, block, mode) => {
    const own = claude !== undefined && claude.real !== agents?.real ? claude : undefined;

    const claudeStep =
        own &&
        stepOf({
            file: own,
            block,
            mode: importsAgents(own.text) ? PLACE_MODE.REPLACE_ONLY : PLACE_MODE.PLACE
        });

    const inClaude =
        (own !== undefined && findListing(own.text).kind !== LISTING_KIND.NONE) ||
        claudeStep?.action === LISTING_ACTION.WRITE;

    const created: FixStep = {
        path: path.join(dir, AGENTS_DOC_FILE),
        action: LISTING_ACTION.WRITE,
        text: `${NEW_AGENTS_TITLE}${LF_EOL}${LF_EOL}${block}${LF_EOL}`
    };

    const missing = mode === PLACE_MODE.APPEND && !inClaude ? created : undefined;
    const agentsStep = agents ? stepOf({ file: agents, block, mode }) : missing;

    return [agentsStep, claudeStep].filter((step) => step !== undefined);
};
