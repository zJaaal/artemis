import { actorName, parseAuditText } from '../audit/audit.js';
import { readTextIfExists } from '../edges/files.js';
import { CommandError } from '../errors/errors.js';
import type { ReadHistoryFn, ReadHistoryRowsFn } from '../models.js';
import { messageOf } from '../utils/error-message.js';
import { HISTORY_DEFAULT_LIMIT, HISTORY_MIN_LIMIT } from './constants.js';
import { historyRows, newestFirst } from './history.js';

/** The text of the audit trail, or undefined when nothing was recorded yet. */
function readAuditText(file: string): string | undefined {
    try {
        return readTextIfExists(file);
    } catch (error) {
        throw new CommandError(`Cannot read the audit trail ${file}: ${messageOf(error)}`, {
            hint: 'Check the permissions of the state folder, or fix "artemis".stateDir in package.json.'
        });
    }
}

/** A value to filter by, as the trail keeps it; none does not filter. */
const filterValue = (value: string | undefined): string | undefined =>
    value === undefined ? undefined : actorName(value);

/**
 * The trail read once: the rows the text of `art history` prints, and the same runs as a flat list,
 * newest first, which is what `--json` and `readHistory` give.
 */
export const readHistoryRows: ReadHistoryRowsFn = (auditFile, options = {}) => {
    const { command, limit = HISTORY_DEFAULT_LIMIT, all } = options;

    if (!Number.isInteger(limit) || limit < HISTORY_MIN_LIMIT) {
        throw new TypeError(
            `readHistory: limit must be a whole number above 0, but got ${String(limit)}`
        );
    }

    const { entries, skipped } = parseAuditText(readAuditText(auditFile) ?? '');

    const rows = historyRows(entries, {
        commandId: command,
        by: filterValue(options.by),
        session: filterValue(options.session),
        limit,
        all
    });

    const chosen = new Set(rows.map((row) => row.entry));

    return { rows, entries: newestFirst(entries).filter((entry) => chosen.has(entry)), skipped };
};

/**
 * The recorded runs of an audit file, newest first by the time each started: the top-level ones,
 * and with `all` the commands they invoked. `command` keeps the runs of one command id, invoked or
 * not; `by` and `session` those of one actor or session; `limit` (default `HISTORY_DEFAULT_LIMIT`)
 * counts top-level runs. It is what `art history --json` prints as `entries` and `skipped`, and
 * what a `run()` caller builds its own `history` on. A missing file has no runs.
 *
 * @throws {TypeError} when `limit` is not a whole number above 0.
 * @throws {CommandError} when the file exists and cannot be read.
 */
export const readHistory: ReadHistoryFn = (auditFile, options = {}) => {
    const { entries, skipped } = readHistoryRows(auditFile, options);

    return { entries, skipped };
};
