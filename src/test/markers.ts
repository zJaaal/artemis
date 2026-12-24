import { pathExists, readTextIfExists } from '../edges/files.js';

import type { Markers } from './models.js';

/** What a grandchild left behind: a missing file is `started: false` or no `result`, never an error. */
export const readMarkers = (startedFile: string, resultFile: string): Markers => ({
    started: pathExists(startedFile),
    result: readTextIfExists(resultFile)
});
