import path from 'node:path';

import { CLI_ROUTE, CONFIG_KEY, MANIFEST_FILE } from '../constants.js';
import { isFolder, readManifest } from '../edges/files.js';
import { CommandError } from '../errors/errors.js';
import type { AssertCommandsFolderFn, CliRoute, ProjectOrThrowFn } from '../models.js';
import { pointsOutside } from '../utils/points-outside.js';
import { findProject, noProjectError } from './settings.js';

// Wiring: the pure project search of settings.ts, given the real disk.

/**
 * The project of a folder, or the no-project error for the route that says what to create. The one place
 * the launcher and the words of the binary (`history`, `new`) find a project from.
 */
export const projectOrThrow: ProjectOrThrowFn = (cwd, route) => {
    const project = findProject(cwd, readManifest, isFolder, route);

    if (!project) {
        throw noProjectError(cwd, route);
    }

    return project;
};

/**
 * The commands folder is missing. For a person running a project: create it, or point `commandsDir`
 * at a parent's (unless it already points outside). For a published tool the end user cannot fix
 * anything, so the hint is for its author, and never suggests running another package's commands.
 */
const missingCommandsError = (commandsDir: string, projectRoot: string, route: CliRoute) => {
    const manifestPath = path.join(projectRoot, MANIFEST_FILE);
    const create = `Create ${commandsDir}, or set "${CONFIG_KEY}": { "commandsDir" } in ${manifestPath}.`;

    const parent =
        ' If the commands live in a parent folder, point commandsDir at them, for example "../commands".';

    const author = ` If this is a published tool, its author has to ship the commands folder (add it to "files" in ${MANIFEST_FILE}).`;

    if (route === CLI_ROUTE.OWN) {
        return new CommandError(`Commands folder not found: ${commandsDir}`, {
            hint: create + author
        });
    }

    return new CommandError(`Commands folder not found: ${commandsDir}`, {
        hint: pointsOutside(commandsDir, projectRoot) ? create : create + parent
    });
};

/** The commands folder of the settings of a project must exist: or a CommandError that says what to create. */
export const assertCommandsFolder: AssertCommandsFolderFn = (settings, project, route) => {
    if (!isFolder(settings.commandsDir)) {
        throw missingCommandsError(settings.commandsDir, project.root, route);
    }
};
