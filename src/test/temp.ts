import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { REMOVE_MAX_RETRIES, REMOVE_RETRY_DELAY_MS } from './constants.js';
import type { TempFolders } from './models.js';

/**
 * Temporary folders for one test file. Call `cleanUp` from `afterEach`; every folder made since
 * the last call is removed, whatever the test did inside it.
 */
export const createTempFolders = (): TempFolders => {
    const made: string[] = [];

    return {
        make: (prefix) => {
            // The native real path: the form the code under test reports (on Windows `runneradmin`, not `RUNNER~1`)
            const folder = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));

            made.push(folder);

            return folder;
        },
        cleanUp: () => {
            made.splice(0).forEach((folder) =>
                fs.rmSync(folder, {
                    recursive: true,
                    force: true,
                    // Windows lets go of the handles of a process that just ended a moment late
                    maxRetries: REMOVE_MAX_RETRIES,
                    retryDelay: REMOVE_RETRY_DELAY_MS
                })
            );
        }
    };
};
