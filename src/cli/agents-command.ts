import { CLI_ROUTE, EXIT_CODE, LISTING_ACTION, LISTING_END, NEWLINE } from '../constants.js';
import { discover } from '../discover/discover.js';
import { createExclusive, writeText } from '../edges/files.js';
import { CommandError } from '../errors/errors.js';
import { manifest } from '../help/help.js';
import type { AgentsCommandFn, AgentsStep, ListingAction, TextFile } from '../models.js';
import { printResult } from '../run/report.js';
import { resolveWorld } from '../run/world.js';
import { messageOf } from '../utils/error-message.js';
import { planAgents } from './agents.js';
import {
    AGENTS_APPEARED_REASON,
    AGENTS_FILE_HINT,
    AGENTS_HELP,
    AGENTS_SHADOW_WARNING,
    AGENTS_USAGE_LINE,
    AGENTS_WORD,
    LIST_SEPARATOR,
    LISTING_CURRENT_PREFIX,
    LISTING_CURRENT_SUFFIX,
    LISTING_UPDATED_PREFIX,
    LISTING_WRITTEN_PREFIX
} from './constants.js';
import { agentFilePaths, readAgentFile } from './listing-files.js';
import { listingBlock } from './listing.js';
import { parsePlainWords } from './plain-words.js';
import { assertCommandsFolder, projectOrThrow } from './project.js';
import { resolveSettings } from './settings.js';
import { shadowsWord } from './shadow.js';
import { wordHelp } from './word-help.js';

const fileError = (verb: string, file: string, reason: string): CommandError =>
    new CommandError(`Could not ${verb} ${file}: ${reason}`, { hint: AGENTS_FILE_HINT });

function readFile(file: string): TextFile | undefined {
    try {
        return readAgentFile(file);
    } catch (error) {
        throw fileError('read', file, messageOf(error));
    }
}

/** Writes one file. A new one is created exclusively: it fails, never overwrites, if it appeared meanwhile. */
function writeStep(step: AgentsStep, isNew: boolean): void {
    if (step.text === undefined) {
        return;
    }

    let created = true;

    try {
        if (isNew) {
            created = createExclusive(step.path, step.text);
        } else {
            writeText(step.path, step.text);
        }
    } catch (error) {
        throw fileError('write', step.path, messageOf(error));
    }

    if (!created) {
        throw fileError('write', step.path, AGENTS_APPEARED_REASON);
    }
}

const textLine = ({ action, path }: AgentsStep): string[] => {
    switch (action) {
        case LISTING_ACTION.WRITE:
            return [`${LISTING_WRITTEN_PREFIX}${path}`];
        case LISTING_ACTION.UPDATE:
            return [`${LISTING_UPDATED_PREFIX}${path}`];
        case LISTING_ACTION.CURRENT:
            return [`${LISTING_CURRENT_PREFIX}${path}${LISTING_CURRENT_SUFFIX}`];
        default:
            return [];
    }
};

const brokenError = (broken: readonly string[]): CommandError =>
    new CommandError(`The command listing in ${broken.join(LIST_SEPARATOR)} has no end marker.`, {
        hint: `Put back the line ${LISTING_END} after it, or delete the block and run art ${AGENTS_WORD} again.`
    });

/**
 * `agents [--quiet] [--json]`: writes the command listing into AGENTS.md (and CLAUDE.md), or brings
 * it up to date. Handled by the shipped binary itself, like `skill`. It only changes its own block.
 */
export const agentsCommand: AgentsCommandFn = async (words, options, cwd) => {
    const read = parsePlainWords(words, { word: AGENTS_WORD, usage: AGENTS_USAGE_LINE });
    const { io } = resolveWorld(options);

    const warn = (message: string): void => {
        if (!read.quiet) {
            io.stderr.write(`${message}\n`);
        }
    };

    if (read.help) {
        io.stdout.write(`${wordHelp({ id: AGENTS_WORD, text: AGENTS_HELP, json: read.json })}\n`);

        return EXIT_CODE.OK;
    }

    const project = projectOrThrow(cwd, CLI_ROUTE.SHIPPED);
    const settings = resolveSettings(project, CLI_ROUTE.SHIPPED);

    assertCommandsFolder(settings, project, CLI_ROUTE.SHIPPED);

    if (shadowsWord(settings.commandsDir, AGENTS_WORD)) {
        warn(`Warning: ${AGENTS_SHADOW_WARNING}`);
    }

    const registry = await discover(settings.commandsDir);

    registry.warnings.forEach((warning) => warn(`Warning: ${warning}`));

    const [agentsPath, claudePath] = agentFilePaths(project.root);
    const agents = readFile(agentsPath);
    const claude = readFile(claudePath);

    const steps = planAgents(
        { dir: project.root, agents, claude },
        listingBlock(manifest(settings.bin, registry))
    );

    const pathsOf = (action: ListingAction): string[] =>
        steps.filter((step) => step.action === action).map((step) => step.path);

    const result = {
        written: pathsOf(LISTING_ACTION.WRITE),
        updated: pathsOf(LISTING_ACTION.UPDATE),
        current: pathsOf(LISTING_ACTION.CURRENT),
        broken: pathsOf(LISTING_ACTION.BROKEN)
    };

    const done = result.written.length + result.updated.length + result.current.length;

    if (result.broken.length && !done) {
        throw brokenError(result.broken);
    }

    result.broken.forEach((file) =>
        warn(
            `Warning: ${file} has a command listing with no end marker; put back the line ${LISTING_END} or delete the block.`
        )
    );

    steps.forEach((step) => writeStep(step, agents === undefined && step.path === agentsPath));

    printResult(io, {
        json: read.json,
        command: AGENTS_WORD,
        text: steps.flatMap(textLine).join(NEWLINE),
        result
    });

    return EXIT_CODE.OK;
};
