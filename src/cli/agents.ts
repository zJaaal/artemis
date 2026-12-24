import path from 'node:path';

import {
    AGENTS_DOC_FILE,
    LF_EOL,
    LISTING_ACTION,
    LISTING_KIND,
    NEW_AGENTS_TITLE,
    PLACE_MODE
} from '../constants.js';
import type { AgentsStep, PlaceMode, PlanAgentsFn, TextFile } from '../models.js';
import { findListing, importsAgents, placeListing } from './listing.js';

// Pure: what `art agents` does to AGENTS.md and CLAUDE.md.

function stepOf(file: TextFile, block: string, mode: PlaceMode): AgentsStep {
    const { text, action } = placeListing(file.text, block, mode);
    const writes = action === LISTING_ACTION.WRITE || action === LISTING_ACTION.UPDATE;

    return { path: file.path, action, ...(writes ? { text } : {}) };
}

/**
 * One step per file, AGENTS.md first. A file reached by two names (a link) is one step. CLAUDE.md
 * never gets a block appended, and is never created; a missing AGENTS.md is created unless CLAUDE.md
 * has a block already or gets one now, so no second copy appears.
 */
export const planAgents: PlanAgentsFn = ({ dir, agents, claude }, block) => {
    const own = claude !== undefined && claude.real !== agents?.real ? claude : undefined;

    const claudeStep =
        own &&
        stepOf(own, block, importsAgents(own.text) ? PLACE_MODE.REPLACE_ONLY : PLACE_MODE.PLACE);

    const inClaude =
        (own !== undefined && findListing(own.text).kind !== LISTING_KIND.NONE) ||
        claudeStep?.action === LISTING_ACTION.WRITE;

    const created: AgentsStep = {
        path: path.join(dir, AGENTS_DOC_FILE),
        action: LISTING_ACTION.WRITE,
        text: `${NEW_AGENTS_TITLE}${LF_EOL}${LF_EOL}${block}${LF_EOL}`
    };

    const missing = inClaude ? undefined : created;
    const agentsStep = agents ? stepOf(agents, block, PLACE_MODE.APPEND) : missing;

    return [agentsStep, claudeStep].filter((step) => step !== undefined);
};
