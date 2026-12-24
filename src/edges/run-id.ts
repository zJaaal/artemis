import { randomUUID } from 'node:crypto';

import { AUDIT_ID_LENGTH } from '../constants.js';
import type { NewRunIdFn } from '../models.js';

// Edge: the randomness behind the id that links an invoked line to its caller.

/** A new id: `AUDIT_ID_LENGTH` hexadecimal characters. */
export const newRunId: NewRunIdFn = () => randomUUID().slice(0, AUDIT_ID_LENGTH);
