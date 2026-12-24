import path from 'node:path';

import { EXIT_CODE, NOT_INTERACTIVE_MESSAGE, POSIX_SEPARATOR, CLI_ROUTE } from '../constants.js';
import { createPrompter } from '../context/context.js';
import { discover } from '../discover/discover.js';
import { isFolder, makeDirectory, pathExists, readManifest, writeText } from '../edges/files.js';
import { CommandError } from '../errors/errors.js';
import { messageOf } from '../utils/error-message.js';
import { manifest } from '../help/help.js';
import type { SkillCommandFn, SkillWords } from '../models.js';
import { printResult } from '../run/report.js';
import { isNonEmptyText } from '../utils/is-text.js';
import { resolveWorld } from '../run/world.js';
import {
    SKILL_HELP,
    SKILL_OVERWRITE_HINT_PREFIX,
    SKILL_SHADOW_WARNING,
    SKILL_WRITE_HINT,
    SKILL_WORD
} from './constants.js';
import { findProject, noProjectError, resolveSettings } from './settings.js';
import { shadowsWord } from './shadow.js';
import { buildSkill } from './skill.js';
import { parseSkillWords } from './skill-words.js';
import { wordHelp } from './word-help.js';

/** Whether the file may be written: it is not there, or `--yes`, or the person says yes. Nobody to ask is an error. */
async function mayWrite(target: string, words: SkillWords, interactive: boolean): Promise<boolean> {
    if (!pathExists(target) || words.yes) {
        return true;
    }

    if (!interactive) {
        throw new CommandError(NOT_INTERACTIVE_MESSAGE, {
            hint: `${SKILL_OVERWRITE_HINT_PREFIX} ${target}.`
        });
    }

    return createPrompter({ interactive: true, flagsSkipQuestions: false }).confirm(
        `Overwrite ${target}?`,
        { hint: `${SKILL_OVERWRITE_HINT_PREFIX} ${target}.` }
    );
}

/**
 * `skill [--write <path>] [--yes] [--quiet] [--json]`: the SKILL.md of this project, built from its
 * commands. Handled by the shipped binary itself, like `init`, `state` and `doctor`. It never
 * overwrites a file without asking: in a terminal it asks, and otherwise it needs `--yes`.
 */
export const skillCommand: SkillCommandFn = async (words, options, cwd) => {
    const parsed = parseSkillWords(words);
    const { io, canPrompt } = resolveWorld(options);

    if (parsed.help) {
        io.stdout.write(`${wordHelp({ id: SKILL_WORD, text: SKILL_HELP, json: parsed.json })}\n`);

        return EXIT_CODE.OK;
    }

    const project = findProject(cwd, readManifest, isFolder, CLI_ROUTE.SHIPPED);

    if (!project) {
        throw noProjectError(cwd, CLI_ROUTE.SHIPPED);
    }

    const { bin, commandsDir } = resolveSettings(project, CLI_ROUTE.SHIPPED);

    if (shadowsWord(commandsDir, SKILL_WORD) && !parsed.quiet) {
        io.stderr.write(`Warning: ${SKILL_SHADOW_WARNING}\n`);
    }

    const registry = await discover(commandsDir);
    const { name, description } = project.manifest;

    const markdown = buildSkill(
        manifest(bin, registry),
        {
            name: isNonEmptyText(name) ? name : undefined,
            description: isNonEmptyText(description) ? description : undefined
        },
        path.relative(project.root, commandsDir).split(path.sep).join(POSIX_SEPARATOR)
    );

    if (parsed.write === undefined) {
        printResult(io, {
            json: parsed.json,
            command: SKILL_WORD,
            text: markdown.trimEnd(),
            result: { markdown }
        });

        return EXIT_CODE.OK;
    }

    const target = path.resolve(cwd, parsed.write);
    const interactive = canPrompt && !parsed.yes && !parsed.json;

    if (isFolder(target)) {
        throw new CommandError(`${target} is a folder, not a file`, { hint: SKILL_WRITE_HINT });
    }

    if (!(await mayWrite(target, parsed, interactive))) {
        io.stdout.write(`Not written: ${target} is unchanged.\n`);

        return EXIT_CODE.OK;
    }

    try {
        makeDirectory(path.dirname(target));
        writeText(target, markdown);
    } catch (error) {
        throw new CommandError(`Could not write ${target}: ${messageOf(error)}`, {
            hint: SKILL_WRITE_HINT
        });
    }

    printResult(io, {
        json: parsed.json,
        command: SKILL_WORD,
        text: `Wrote ${target}`,
        result: { file: target }
    });

    return EXIT_CODE.OK;
};
