import { killTree } from '../edges/exec.js';

import { IS_WINDOWS } from './constants.js';

/** Ends one detached child and what it started, whether or not it is still there. */
async function endOne(pid: number): Promise<void> {
    if (IS_WINDOWS) {
        // There are no process groups there: a negative pid signals nothing
        return killTree(pid);
    }

    try {
        process.kill(-pid, 'SIGKILL');
    } catch {
        // ESRCH: it is already gone, which is what the cleanup wanted
    }
}

/** A pid a child can have. `kill(-0)` would end the process group of the test runner itself. */
const isChildPid = (pid: number): boolean => pid > 0;

/** A detached child is nobody's to stop but the test's: ends every one given and empties the list. */
export async function endDetached(pids: number[]): Promise<void> {
    await Promise.all(pids.splice(0).filter(isChildPid).map(endOne));
}
