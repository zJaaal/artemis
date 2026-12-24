import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Node reports the frames of an ES module as file URLs of its real path. The test runner loads
// these files its own way, so the helper gives the error the stack Node would have given it.
export const bug = (moduleUrl, position) => {
    const file = pathToFileURL(fs.realpathSync.native(fileURLToPath(moduleUrl))).href;
    const error = new TypeError('nothing to read');

    error.stack = `TypeError: nothing to read\n    at run (${file}:${position})`;

    return error;
};
