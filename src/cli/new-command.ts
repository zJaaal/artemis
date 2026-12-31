import path from 'node:path';

import { COMMAND_EXTENSION, EXIT_CODE, NEWLINE, NEXT_PREFIX, CLI_ROUTE } from '../constants.js';
import { createExclusive, isFolder, makeDirectory, pathExists } from '../edges/files.js';
import { CommandError } from '../errors/errors.js';
import type { EarlierCommand, NewCommandFn, NewSpec } from '../models.js';
import { printResult } from '../run/report.js';
import { resolveWorld } from '../run/world.js';
import { messageOf } from '../utils/error-message.js';
import {
    LISTING_STALE_JOINER,
    MODULE_TYPE,
    NEW_HELP,
    NEW_NEXT_FIX,
    NEW_NEXT_FIX_REASON_MIDDLE,
    NEW_NEXT_FIX_REASON_PREFIX,
    NEW_WORD,
    TYPE_WARNING
} from './constants.js';
import { refreshListing } from './listing-refresh.js';
import { writtenLines } from './listing.js';
import { checkNew, commandFile, parseNewWords, renderCommand } from './new.js';
import { projectOrThrow } from './project.js';
import { resolveSettings } from './settings.js';
import { wordHelp } from './word-help.js';

/** The file exists: nothing is written over it. */
const fileExists = (file: string): CommandError =>
    new CommandError(`${file} already exists`, {
        hint: 'Pick another name, or edit that file: new never overwrites one.'
    });

/** The folder of a topic with the name of the command is there: a name cannot be both. */
const topicExists = (folder: string, id: string): CommandError =>
    new CommandError(
        `${folder} is a topic (a folder of commands), so "${id}" cannot be a command`,
        {
            hint: 'Pick another name, or put the command inside that topic.'
        }
    );

/** An earlier word is already a command file: a name cannot be both a command and a topic. */
const commandIsTopic = (file: string, prefix: string): CommandError =>
    new CommandError(`${file} is already the command "${prefix}", which cannot also be a topic`, {
        hint: 'Pick another name for the new command.'
    });

/** The words of the id that are already a command file, as the first of them and its file. */
function earlierCommand(commandsDir: string, words: readonly string[]): EarlierCommand | undefined {
    return words
        .slice(0, -1)
        .map((_, index) => words.slice(0, index + 1))
        .map((prefix) => ({
            prefix: prefix.join(' '),
            file: path.join(commandsDir, ...prefix) + COMMAND_EXTENSION
        }))
        .find(({ file }) => pathExists(file));
}

/** Refuses, with nothing written, a name that is already a command file or a topic. */
function assertFree(commandsDir: string, words: readonly string[], file: string): void {
    const id = words.join(' ');
    const folder = file.slice(0, -COMMAND_EXTENSION.length);
    const earlier = earlierCommand(commandsDir, words);

    if (pathExists(file)) {
        throw fileExists(file);
    }

    if (isFolder(folder)) {
        throw topicExists(folder, id);
    }

    if (earlier !== undefined) {
        throw commandIsTopic(earlier.file, earlier.prefix);
    }
}

/** Writes the file, creating the folders. A file that appears meanwhile is refused too. */
function writeCommandFile(file: string, spec: NewSpec): void {
    try {
        makeDirectory(path.dirname(file));
    } catch (error) {
        throw new CommandError(`Cannot create the folder of ${file}: ${messageOf(error)}`, {
            hint: 'Check that no part of that path is a file, and that you can write there.'
        });
    }

    if (!createExclusive(file, renderCommand(spec))) {
        throw fileExists(file);
    }
}

/**
 * `new <command words>... --description <text> [--arg <name>]... [--flag <name>]... [--destructive]
 * [--supports-dry-run]`: writes the file of a new command in the commands folder of the project,
 * never over a file that exists. Handled by the shipped binary itself. The words are read and
 * checked first, so `--help` and a wrong command line are answered where there is no project too.
 */
export const newCommand: NewCommandFn = async (words, host, cwd) => {
    const read = parseNewWords(words);
    const { io } = resolveWorld(host);

    if (read.help) {
        io.stdout.write(`${wordHelp({ id: NEW_WORD, text: NEW_HELP, json: read.json })}\n`);

        return EXIT_CODE.OK;
    }

    const spec = checkNew(read);
    const project = projectOrThrow(cwd, CLI_ROUTE.SHIPPED);
    const { bin, commandsDir } = resolveSettings(project, CLI_ROUTE.SHIPPED);
    const file = commandFile(commandsDir, spec.words);
    const id = spec.words.join(' ');

    assertFree(commandsDir, spec.words, file);
    writeCommandFile(file, spec);

    if (project.manifest.type !== MODULE_TYPE && !read.quiet) {
        io.stderr.write(`Warning: ${TYPE_WARNING}\n`);
    }

    const { warnings, ...listing } = await refreshListing(project.root, { bin, commandsDir });
    const listed = [...listing.written, ...listing.updated];
    const help = `${bin} ${id} --help`;
    const fix = `${bin} ${NEW_NEXT_FIX}`;
    const files = listed.map((file) => path.basename(file)).join(LISTING_STALE_JOINER);
    const next = listed.length ? [help, fix] : [help];

    const shown = listed.length
        ? [help, `${fix}${NEW_NEXT_FIX_REASON_PREFIX}${id}${NEW_NEXT_FIX_REASON_MIDDLE}${files}`]
        : [help];

    if (!read.quiet) {
        warnings.forEach((warning) => io.stderr.write(`Warning: ${warning}\n`));
    }

    printResult(io, {
        json: read.json,
        command: NEW_WORD,
        text: [`Created ${file}`, ...writtenLines(listing)].join(NEWLINE),
        result: { id, file, ...(listed.length ? { listing: listed } : {}) },
        extras: { next }
    });

    if (!read.json && !read.quiet) {
        shown.forEach((line) => io.stderr.write(`${NEXT_PREFIX} ${line}\n`));
    }

    return EXIT_CODE.OK;
};
