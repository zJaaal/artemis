import { describe, expect, test } from 'vitest';

import { AUDIT_ID_LENGTH } from '../constants.js';
import { newRunId } from './run-id.js';

describe('newRunId', () => {
    test('is AUDIT_ID_LENGTH hexadecimal characters', () => {
        expect(newRunId()).toMatch(new RegExp(`^[0-9a-f]{${AUDIT_ID_LENGTH}}$`));
    });

    test('is a different one each time', () => {
        expect(newRunId()).not.toBe(newRunId());
    });
});
