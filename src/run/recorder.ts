import { buildAuditLine } from '../audit/audit.js';
import { AUDIT_WRITE_WARNING } from '../constants.js';
import type { CreateRecorderFn } from '../models.js';
import { messageOf } from '../utils/error-message.js';

/**
 * The one writer of a run's audit lines, the typed call's and the invoked ones. It puts the run's
 * actor on each, and a failed write is a warning, once per run, never a change of the result.
 */
export const createRecorder: CreateRecorderFn = ({ file, edges, actor, quiet, io, style }) => {
    let warned = false;

    return {
        now: edges.now,
        newRunId: edges.newRunId,
        record: ({ error, ...facts }) => {
            const line = buildAuditLine({
                ...facts,
                actor,
                endedAt: edges.now(),
                error: error === undefined ? undefined : messageOf(error)
            });

            try {
                edges.append(file, JSON.stringify(line));
            } catch (writeError) {
                if (!quiet && !warned) {
                    warned = true;

                    io.stderr.write(
                        `${style.yellow('warning:')} ${AUDIT_WRITE_WARNING} ${file}: ${messageOf(writeError)}\n`
                    );
                }
            }
        }
    };
};
