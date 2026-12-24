/** Whether a process is still there: signal 0 only asks. */
export const isAlive = (pid: number): boolean => {
    try {
        process.kill(pid, 0);

        return true;
    } catch {
        // ignoreProcessGone: the error of signal 0 is how a process that is gone answers
        return false;
    }
};
