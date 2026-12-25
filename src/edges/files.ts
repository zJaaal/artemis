import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
    ATOMIC_RENAME_RETRIES,
    ATOMIC_RENAME_RETRY_CODES,
    ATOMIC_RENAME_RETRY_MS,
    BUSY_READ_CODES,
    BUSY_READ_RETRIES,
    BUSY_READ_RETRY_MS,
    ERROR_CODE,
    FOLDER_PROBLEM,
    NO_ACCESS_CODES,
    JSON_EXTENSION,
    MANIFEST_FILE,
    TEMP_SUFFIX,
    WINDOWS_PLATFORM
} from '../constants.js';
import { CommandError } from '../errors/errors.js';
import { messageOf } from '../utils/error-message.js';
import { isRecord } from '../utils/is-record.js';
import { codeOf } from '../utils/error-code.js';
import { sleepSync } from './sleep.js';

import type {
    AppendTextFn,
    CreateExclusiveFn,
    FolderProblem,
    FolderProblemFn,
    IsFileFn,
    IsFolderFn,
    ListDirectoryFn,
    ListJsonFilesFn,
    ManifestRead,
    MakeDirectoryFn,
    ModifiedAtFn,
    PathExistsFn,
    ReadManifestFn,
    ReadTextIfExistsFn,
    ReadTextWhenFreeFn,
    BusyReadEdges,
    RealPathFn,
    RemoveFileFn,
    RenameEdges,
    RenameWithRetryFn,
    WriteAtomicFn,
    WriteTextFn
} from '../models.js';

// Edge: the only place the framework and the terminal kit touch the filesystem.

export const listDirectory: ListDirectoryFn = (dir) =>
    fs
        .readdirSync(dir, { withFileTypes: true })
        .map((entry) => ({ name: entry.name, isDirectory: entry.isDirectory() }));

/** Whether a link leads to a file. One that cannot be followed for another reason than leading nowhere (a loop, no permission) is listed too, so `art state` can say why. */
function linkLeadsToFile(link: string): boolean {
    try {
        return fs.statSync(link).isFile();
    } catch (error) {
        return codeOf(error) !== ERROR_CODE.MISSING;
    }
}

/** A file, or a symbolic link to one: the store reads and writes through links, so a listing must see them. */
const isFileOrLinkToFile = (dir: string, entry: fs.Dirent): boolean =>
    entry.isFile() || (entry.isSymbolicLink() && linkLeadsToFile(path.join(dir, entry.name)));

/** Only `*.json` files count: `<doc>.json.lock` and `<doc>.json.<pid>.<token>.tmp` are never listed. */
export const listJsonFiles: ListJsonFilesFn = (dir) => {
    try {
        return fs
            .readdirSync(dir, { withFileTypes: true })
            .filter(
                (entry) => entry.name.endsWith(JSON_EXTENSION) && isFileOrLinkToFile(dir, entry)
            )
            .map((entry) => entry.name)
            .sort();
    } catch (error) {
        if (codeOf(error) === ERROR_CODE.MISSING) {
            return [];
        }

        throw error;
    }
};

export const pathExists: PathExistsFn = (path) => fs.existsSync(path);

export const makeDirectory: MakeDirectoryFn = (dir) => {
    fs.mkdirSync(dir, { recursive: true });
};

export const writeText: WriteTextFn = (file, text) => {
    fs.writeFileSync(file, text);
};

export const appendText: AppendTextFn = (file, text) => {
    fs.appendFileSync(file, text);
};

/** Removing a file that is not there is not an error: the goal is that it is gone. */
export const removeFile: RemoveFileFn = (file) => {
    fs.rmSync(file, { force: true });
};

const REAL_RENAME_EDGES: RenameEdges = {
    rename: fs.renameSync,
    sleep: sleepSync,
    platform: process.platform
};

/** Whether a failed rename is the kind Windows reports while another process has the target open. */
const isBusyRename = (error: unknown): boolean =>
    ATOMIC_RENAME_RETRY_CODES.includes(codeOf(error) ?? '');

/**
 * Renames `from` over `to`. On Windows a rename over a file another process has open fails with
 * EPERM, EACCES or EBUSY until that process lets go, so those are tried again `ATOMIC_RENAME_RETRIES`
 * times, `ATOMIC_RENAME_RETRY_MS` apart, and then the last error is thrown. Anywhere else, one try.
 */
export const renameWithRetry: RenameWithRetryFn = (from, to, edges = REAL_RENAME_EDGES) => {
    const retries = edges.platform === WINDOWS_PLATFORM ? ATOMIC_RENAME_RETRIES : 0;

    for (let attempt = 0; ; attempt++) {
        try {
            edges.rename(from, to);

            return;
        } catch (error) {
            if (attempt >= retries || !isBusyRename(error)) {
                throw error;
            }

            edges.sleep(ATOMIC_RENAME_RETRY_MS);
        }
    }
};

/**
 * Writes the text next to the file and renames it into place, so a crash or a reader never sees
 * half a file. The temporary file is named after the process, and removed whatever happens.
 */
export const writeAtomic: WriteAtomicFn = (file, text) => {
    const staging = `${file}.${process.pid}.${randomUUID()}${TEMP_SUFFIX}`;

    try {
        fs.writeFileSync(staging, text);
        renameWithRetry(staging, file);
    } finally {
        fs.rmSync(staging, { force: true });
    }
};

/** The text of a file, or undefined when it is not there (someone may remove it at any moment). */
export const readTextIfExists: ReadTextIfExistsFn = (file) => {
    try {
        return fs.readFileSync(file, 'utf8');
    } catch (error) {
        if (codeOf(error) === ERROR_CODE.MISSING) {
            return undefined;
        }

        throw error;
    }
};

const REAL_BUSY_READ_EDGES: BusyReadEdges = {
    read: readTextIfExists,
    sleep: sleepSync
};

/** Whether a failed read is the kind Windows reports while the file is being deleted. */
const isBusyRead = (error: unknown): boolean => BUSY_READ_CODES.includes(codeOf(error) ?? '');

/**
 * `readTextIfExists` for a file another process may be deleting. Windows keeps a deleted file in a
 * pending state until the last handle closes, so a busy read is tried again `BUSY_READ_RETRIES`
 * times, `BUSY_READ_RETRY_MS` apart, and then the last error is thrown.
 */
export const readTextWhenFree: ReadTextWhenFreeFn = (file, edges) => {
    const { read, sleep } = { ...REAL_BUSY_READ_EDGES, ...edges };

    for (let attempt = 0; ; attempt++) {
        try {
            return read(file);
        } catch (error) {
            if (attempt >= BUSY_READ_RETRIES || !isBusyRead(error)) {
                throw error;
            }

            sleep(BUSY_READ_RETRY_MS);
        }
    }
};

/**
 * Creates the file with its whole content already in it, or says someone else has it. The text is
 * written to a staging file that is then hard-linked into place, so the file can never be seen
 * empty or half written, and the link fails if the file already exists.
 */
export const createExclusive: CreateExclusiveFn = (file, text) => {
    const staging = `${file}.${randomUUID()}${TEMP_SUFFIX}`;

    fs.writeFileSync(staging, text);

    try {
        fs.linkSync(staging, file);

        return true;
    } catch (error) {
        if (codeOf(error) === ERROR_CODE.EXISTS) {
            return false;
        }

        throw error;
    } finally {
        fs.rmSync(staging, { force: true });
    }
};

export const modifiedAt: ModifiedAtFn = (file) =>
    fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs;

/**
 * The real path of a folder, as the disk says it: `realpathSync.native` expands the short names of
 * Windows (`RUNNER~1` is `runneradmin`) and returns the case the disk has. One that does not exist
 * yet has none, so it is resolved as given.
 */
export const realPathOrResolve: RealPathFn = (folder) => {
    try {
        return fs.realpathSync.native(folder);
    } catch {
        // Nothing to lose: a folder that does not exist yet is used by its resolved path.
        return path.resolve(folder);
    }
};

/** A package.json that cannot be read: the file is named, and nothing is thrown. */
const unreadable = (file: string, error: unknown): ManifestRead => ({
    error: new CommandError(`Cannot read ${file}: ${messageOf(error)}`, {
        hint: 'Check that it is a readable file, or run from a folder whose package.json is.'
    })
});

function parseManifest(file: string, text: string): ManifestRead {
    try {
        const parsed: unknown = JSON.parse(text);

        if (isRecord(parsed)) {
            return { manifest: parsed, text };
        }
    } catch (error) {
        return {
            error: new CommandError(`${file} is not valid JSON: ${messageOf(error)}`, {
                hint: 'Fix the file, or run from a folder whose package.json is valid.'
            })
        };
    }

    return {
        error: new CommandError(`${file} must contain a JSON object`, {
            hint: 'A package.json is an object, such as { "name": "my-project" }.'
        })
    };
}

/**
 * What the package.json of a folder says, or undefined when the folder has none. A file that cannot
 * be read, is not valid JSON or is not an object is returned as an error, not thrown: whether it
 * matters depends on whether it turns out to be the project.
 */
export const readManifest: ReadManifestFn = (dir) => {
    const file = path.join(dir, MANIFEST_FILE);
    let text: string | undefined;

    try {
        text = readTextIfExists(file);
    } catch (error) {
        return unreadable(file, error);
    }

    return text === undefined ? undefined : parseManifest(file, text);
};

/** What a path that is not there is: missing, or not a folder when the nearest part that exists is a file (Windows says ENOENT for both). */
function missingOrBlocked(folder: string): FolderProblem {
    const parent = path.dirname(folder);

    if (parent === folder) {
        return FOLDER_PROBLEM.MISSING;
    }

    try {
        const found = fs.statSync(parent, { throwIfNoEntry: false });

        if (found === undefined) {
            return missingOrBlocked(parent);
        }

        return found.isDirectory() ? FOLDER_PROBLEM.MISSING : FOLDER_PROBLEM.NOT_A_FOLDER;
    } catch {
        // ignoreUnreadableParent: if a part of the path cannot even be looked at, it is plainly not there
        return FOLDER_PROBLEM.MISSING;
    }
}

/**
 * Why a child cannot run in a folder, or undefined when it can (or when the disk says something
 * else, which the spawn then reports in its own words). Three kinds: the folder is not there, it is
 * not a folder (a file, or a parent that is one), or this user cannot enter it (EACCES or EPERM, on
 * it or on a parent).
 */
export const folderProblem: FolderProblemFn = (folder) => {
    try {
        if (!fs.statSync(folder).isDirectory()) {
            return FOLDER_PROBLEM.NOT_A_FOLDER;
        }

        fs.accessSync(folder, fs.constants.X_OK);

        return undefined;
    } catch (error) {
        const code = codeOf(error);

        if (code === ERROR_CODE.MISSING) {
            return missingOrBlocked(folder);
        }

        if (code === ERROR_CODE.NOT_A_DIRECTORY) {
            return FOLDER_PROBLEM.NOT_A_FOLDER;
        }

        // Only a permission error is "no access": anything else (a symlink loop, a name too long) is
        // not this check's to explain, so the spawn goes ahead and Node's own message is the error
        return NO_ACCESS_CODES.includes(code ?? '') ? FOLDER_PROBLEM.NO_ACCESS : undefined;
    }
};

/** Whether the path is a regular file (or a link to one). */
export const isFile: IsFileFn = (target) =>
    fs.statSync(target, { throwIfNoEntry: false })?.isFile() ?? false;

export const isFolder: IsFolderFn = (target) =>
    fs.statSync(target, { throwIfNoEntry: false })?.isDirectory() ?? false;
